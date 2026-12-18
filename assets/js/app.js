/* ==========================================================================
   FPA AI — Liquidity Planning · shared state, helpers and shell
   ========================================================================== */
(function (root) {
  'use strict';
  var D = root.TQLData;
  var C = root.TQLCalc;
  var App = root.TQLApp = {};

  var KEY = 'lp.state.v1';
  var DEFAULTS = {
    view: 'dashboard', entityId: 'all', currency: 'USD', theme: 'light', collapsed: false,
    trendRange: 90, flowMode: 'weekly', distMode: 'bank', lastRefreshLabel: 'just now',
    assumptions: Object.assign({}, D.defaults),
    sim: { collectionsDrop: 0, delayDays: 0, supplierInc: 0, payrollInc: 0, financing: 0 },
    simApplied: false, alertState: {}, notificationsRead: []
  };

  App.state = (function () {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return Object.assign({}, DEFAULTS);
      var p = JSON.parse(raw);
      return Object.assign({}, DEFAULTS, p, {
        assumptions: Object.assign({}, D.defaults, p.assumptions || {}),
        sim: Object.assign({}, DEFAULTS.sim, p.sim || {}),
        alertState: p.alertState || {}, notificationsRead: p.notificationsRead || []
      });
    } catch (e) { return Object.assign({}, DEFAULTS); }
  })();

  App.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(App.state)); } catch (e) { /* storage disabled */ }
  };

  function q(id) { return document.getElementById(id); }
  App.q = q;
  App.set = function (id, v) { var el = q(id); if (el) el.textContent = v; };
  App.html = function (id, v) { var el = q(id); if (el) el.innerHTML = v; };

  /* ------------------------------------------------------------- icons -- */
  App.icon = function (name) { return '<i data-lucide="' + name + '"></i>'; };
  App.refreshIcons = function () { try { root.lucide.createIcons(); } catch (e) { /* noop */ } };

  /* ------------------------------------------------------- number formats -- */
  function symbol() { return (D.fx[App.state.currency] || D.fx.USD).symbol; }
  App.convert = function (usd) { return C.toDisplay(usd, App.state.currency); };

  App.money = function (usd, digits) {
    if (usd === null || usd === undefined || !isFinite(usd)) return '—';
    var v = App.convert(usd), abs = Math.abs(v), d = digits === undefined ? 1 : digits;
    var sign = v < 0 ? '-' : '';
    if (abs >= 1e9) return sign + symbol() + (abs / 1e9).toFixed(d) + 'B';
    if (abs >= 1e6) return sign + symbol() + (abs / 1e6).toFixed(d) + 'M';
    if (abs >= 1e3) return sign + symbol() + Math.round(abs / 1e3) + 'K';
    return sign + symbol() + Math.round(abs);
  };
  App.moneyFull = function (usd) { return symbol() + Math.round(App.convert(usd)).toLocaleString('en-US'); };
  App.pct = function (v, d) { return (v >= 0 ? '+' : '-') + Math.abs(v).toFixed(d === undefined ? 1 : d) + '%'; };
  root.TQLCharts.setMoney(App.money);

  /* ------------------------------------------------------------- toasts -- */
  App.toast = function (title, kind, sub) {
    var stack = q('toastStack');
    if (!stack) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = '<div class="t-title">' + title + '</div>' + (sub ? '<div class="t-sub">' + sub + '</div>' : '');
    stack.appendChild(el);
    setTimeout(function () { el.remove(); }, 3800);
  };

  /* -------------------------------------------------------------- overlays -- */
  App.closeOverlay = function () { var el = q('overlayRoot'); if (el) el.innerHTML = ''; };

  function overlay(markup) {
    App.html('overlayRoot', '<div class="overlay" id="ovBackdrop">' + markup + '</div>');
    App.refreshIcons();
    q('ovClose').addEventListener('click', App.closeOverlay);
    q('ovBackdrop').addEventListener('click', function (e) { if (e.target.id === 'ovBackdrop') App.closeOverlay(); });
  }

  App.modal = function (o) {
    overlay(
      '<div class="modal ' + (o.size || '') + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><div><div class="mh-title">' + o.title + '</div>' +
        (o.sub ? '<div class="mh-sub">' + o.sub + '</div>' : '') + '</div>' +
        '<button class="icon-btn" id="ovClose" aria-label="Close">' + App.icon('x') + '</button></div>' +
        '<div class="modal-body">' + (o.body || '') + '</div>' +
        (o.footer ? '<div class="modal-foot">' + o.footer + '</div>' : '') +
      '</div>'
    );
  };

  App.drawer = function (o) {
    overlay(
      '<aside class="drawer ' + (o.wide ? 'wide' : '') + '" role="dialog">' +
        '<div class="drawer-head"><div><div class="dh-title">' + o.title + '</div>' +
        (o.sub ? '<div class="dh-sub">' + o.sub + '</div>' : '') + '</div>' +
        '<button class="icon-btn" id="ovClose" aria-label="Close">' + App.icon('x') + '</button></div>' +
        '<div class="drawer-body">' + (o.body || '') + '</div>' +
        (o.footer ? '<div class="drawer-foot">' + o.footer + '</div>' : '') +
      '</aside>'
    );
  };

  /* ------------------------------------------------------------------ CSV -- */
  App.csv = function (filename, headers, rows) {
    var lines = [headers.join(',')].concat(rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c === null || c === undefined ? '' : c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }));
    var blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    App.toast('Export ready', 'success', filename);
  };

  /* ------------------------------------------------------------ sidebar -- */
  var NAV = [
    { id: 'dashboard', label: 'Liquidity Dashboard', icon: 'layout-dashboard' },
    { id: 'forecast', label: 'Liquidity Forecast', icon: 'trending-up' },
    { id: 'risk', label: 'Risk & Alerts', icon: 'shield-alert' },
    { id: 'copilot', label: 'AI Liquidity Copilot', icon: 'sparkles', action: 'copilot' }
  ];

  function renderHeader() {
    var tabs = NAV.map(function (n) {
      var active = n.id === App.state.view ? ' active' : '';
      return '<button class="st-tab' + active + '" data-nav="' + n.id + '">' + n.label + '</button>';
    }).join('');

    App.html('studioTop',
      '<div class="st-inner">' +
        '<a class="st-brand" href="../index.html" aria-label="FPA AI — all financial tools" title="FPA AI — all financial tools">' +
          '<img src="assets/images/fpa-logo-transparent.png" alt="FPA AI">' +
          '<span class="st-divider"></span>' +
          '<span><span class="st-name">Liquidity Planning</span>' +
            '<span class="st-tag">FPA AI studio</span></span>' +
        '</a>' +
        '<nav class="st-nav" aria-label="Sections">' + tabs + '</nav>' +
        '<div class="st-actions">' +
          '<span class="st-liq" id="stLiq"><span class="dot"></span>' +
            '<span class="lbl">Liquidity</span><span class="val" id="stLiqValue">—</span></span>' +
          '<a class="st-tab" href="../index.html">All tools</a>' +
        '</div>' +
      '</div>'
    );

    var s = App.state;
    var entityOpts = '<option value="all"' + (s.entityId === 'all' ? ' selected' : '') + '>All entities</option>' +
      D.entities.map(function (e) {
        return '<option value="' + e.id + '"' + (s.entityId === e.id ? ' selected' : '') + '>' + e.short + '</option>';
      }).join('');
    var ccyOpts = Object.keys(D.fx).map(function (c) {
      return '<option value="' + c + '"' + (s.currency === c ? ' selected' : '') + '>' + c + '</option>';
    }).join('');

    App.html('studioContext',
      '<div class="sc-inner">' +
        '<select class="ctx-select" id="ctxOrg" aria-label="Organization"><option>' + D.org.name + '</option></select>' +
        '<select class="ctx-select" id="ctxEntity" aria-label="Legal entity">' + entityOpts + '</select>' +
        '<select class="ctx-select" id="ctxCurrency" aria-label="Reporting currency">' + ccyOpts + '</select>' +
        '<span class="ctx-select ctx-date" id="ctxDate">' + D.todayLong + '</span>' +
        '<span class="badge amber demo-badge">Demo environment</span>' +
        '<span class="sc-spacer"></span>' +
        '<button class="refresh-pill" id="refreshPill" data-tip="Re-read sample balances">' +
          '<span class="live-dot"></span><span id="refreshText">' + s.lastRefreshLabel + '</span></button>' +
        '<button class="icon-btn" id="aiBtn" aria-label="Open FPA-AI Bot" data-tip="FPA-AI Bot · ⌘J">' + App.icon('sparkles') + '</button>' +
        '<button class="icon-btn" id="notifBtn" aria-label="Notifications" data-tip="Notifications">' + App.icon('bell') + '<span class="dot-badge" id="notifCount"></span></button>' +
        '<button class="icon-btn" id="themeBtn" aria-label="Toggle theme" data-tip="Light / dark">' + App.icon(s.theme === 'dark' ? 'sun' : 'moon') + '</button>' +
        '<button class="user-chip" id="userChip" aria-label="User menu">' +
          '<span class="avatar">MC</span>' +
          '<span><span class="uc-name">Megan Caldwell</span><br><span class="uc-role">Chief Financial Officer</span></span>' +
          App.icon('chevron-down') +
        '</button>' +
      '</div>'
    );
    App.refreshIcons();
  }

  /* ----------------------------------------------------------- view nav -- */
  App.go = function (view) {
    if (view === 'copilot') { if (root.TQLCopilot) root.TQLCopilot.open(); return; }
    App.state.view = view;
    App.save();
    ['dashboard', 'forecast', 'risk'].forEach(function (v) {
      var el = q('view-' + v);
      if (el) el.classList.toggle('hide', v !== view);
    });
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === view);
    });
    App.renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  App.themeToggle = function () {
    App.state.theme = App.state.theme === 'dark' ? 'light' : 'dark';
    App.save();
    document.documentElement.setAttribute('data-theme', App.state.theme);
    renderHeader();
    App.renderAll();
  };

  /* ------------------------------------------------------- notifications -- */
  function notificationCount() {
    var alerts = C.alerts(App.state.entityId, App.state.assumptions);
    return alerts.filter(function (a) {
      return a.status === 'open' && App.state.notificationsRead.indexOf(a.id) < 0;
    }).length;
  }

  App.openNotifications = function () {
    var alerts = C.alerts(App.state.entityId, App.state.assumptions);
    var rows = alerts.map(function (a) {
      var read = App.state.notificationsRead.indexOf(a.id) >= 0;
      return '<div class="notif' + (read ? ' read' : '') + '">' +
        '<div class="notif-title">' + a.title + '</div>' +
        '<div class="notif-sub">' + (a.date ? D.fmtDate(a.date) : 'No date') + ' · ' + a.category + '</div></div>';
    }).join('');
    App.drawer({
      title: 'Notification centre',
      sub: alerts.filter(function (a) { return a.status === 'open'; }).length + ' open signals',
      body: rows || '<div class="empty">No notifications.</div>',
      footer: '<button class="btn sm" id="markRead">Mark all as read</button>'
    });
    var btn = q('markRead');
    if (btn) btn.addEventListener('click', function () {
      App.state.notificationsRead = alerts.map(function (a) { return a.id; });
      App.save();
      App.closeOverlay();
      App.renderAll();
      App.toast('Notifications cleared', 'success');
    });
  };

  /* ------------------------------------------------------------ user menu -- */
  App.userMenu = function () {
    App.modal({
      title: 'Megan Caldwell',
      sub: 'Chief Financial Officer · full workspace access',
      body:
        '<div class="field mb-12"><label>Role</label><div class="muted tiny">Approver for liquidity actions</div></div>' +
        '<div class="disclaimer">This workspace is read-only for other roles. No authentication is enforced.</div>',
      footer: '<button class="btn sm ghost" id="signOut">Sign out</button>' +
        '<button class="btn sm danger ml-auto" id="resetWs">Reset workspace</button>'
    });
    q('signOut').addEventListener('click', function () { App.closeOverlay(); App.toast('Signed out (preview).'); });
    q('resetWs').addEventListener('click', function () {
      try { localStorage.removeItem(KEY); } catch (e) { /* noop */ }
      App.state = Object.assign({}, DEFAULTS);
      App.closeOverlay();
      document.documentElement.setAttribute('data-theme', 'light');
      renderHeader(); renderHeader();
      App.renderAll();
      App.toast('Workspace reset', 'success', 'Sample data and assumptions restored.');
    });
  };

  /* --------------------------------------------------------------- bind -- */
  function bindShell() {
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var id = a.getAttribute('data-nav');
        if (id === 'copilot') { if (root.TQLCopilot) root.TQLCopilot.open(); }
        else App.go(id);
      });
    });

    q('themeBtn').addEventListener('click', App.themeToggle);
    q('notifBtn').addEventListener('click', App.openNotifications);
    q('userChip').addEventListener('click', App.userMenu);
    q('aiBtn').addEventListener('click', function () { if (root.TQLCopilot) root.TQLCopilot.open(); });

    q('refreshPill').addEventListener('click', function () {
      App.state.lastRefreshLabel = 'just now';
      App.save();
      q('refreshText').textContent = 'Refreshed just now';
      App.toast('Sample balances re-read', 'success', 'Balances re-stated from the sample dataset.');
    });
    q('refreshText').textContent = 'Refreshed ' + App.state.lastRefreshLabel;

    q('ctxEntity').addEventListener('change', function () {
      App.state.entityId = this.value; App.save(); App.renderAll();
    });
    q('ctxCurrency').addEventListener('change', function () {
      App.state.currency = this.value; App.save(); App.renderAll();
    });

    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault();
        if (root.TQLCopilot) root.TQLCopilot.toggle();
      }
      if (e.key === 'Escape') {
        App.closeOverlay();
        if (root.TQLCopilot) root.TQLCopilot.close();
      }
    });
  }

  /* --------------------------------------------------------------- boot -- */
  App.boot = function () {
    document.documentElement.setAttribute('data-theme', App.state.theme);
    renderHeader();
    bindShell();
    App.go(App.state.view || 'dashboard');
    if (root.TQLCopilot) root.TQLCopilot.mount();
    document.body.classList.add('app-ready');
  };

  /* ----------------------------------------------------------- resize -- */
  window.addEventListener('resize', App.renderAll);
})(window);

/* ==========================================================================
   FPA AI — Liquidity Planning · risk & alerts view
   ========================================================================== */
(function (root) {
  'use strict';
  var App = root.TQLApp;
  var D = root.TQLData;
  var C = root.TQLCalc;
  var q = App.q;

  function list() {
    return C.alerts(App.state.entityId, App.state.assumptions).map(function (a) {
      var st = App.state.alertState[a.id] || {};
      return Object.assign({}, a, {
        status: st.status || a.status,
        ownerId: st.ownerId || a.ownerId
      });
    });
  }

  function ownerName(id) {
    var p = D.people.filter(function (x) { return x.id === id; })[0];
    return p ? p.name : 'Unassigned';
  }

  /* ------------------------------------------------------------- summary -- */
  function renderSummary(alerts) {
    var open = alerts.filter(function (a) { return a.status === 'open'; });
    var counts = { critical: 0, high: 0, medium: 0 };
    open.forEach(function (a) { counts[a.severity] = (counts[a.severity] || 0) + 1; });
    var impact = open.reduce(function (s, a) { return s + Math.abs(a.impact || 0); }, 0);
    var resolved = alerts.filter(function (a) { return a.status === 'resolved'; }).length;

    App.set('riskChip', open.length + ' open signals');

    var rows = [
      { name: 'Critical', color: 'var(--red)', count: counts.critical },
      { name: 'High', color: '#EE7B3E', count: counts.high },
      { name: 'Medium', color: 'var(--amber)', count: counts.medium },
      { name: 'Resolved this session', color: 'var(--green)', count: resolved }
    ];
    App.html('riskSummary',
      '<div class="summary-tiles">' +
        rows.map(function (r) {
          return '<div class="st-row"><span class="st-dot" style="background:' + r.color + '"></span>' +
            '<span class="st-name">' + r.name + '</span><span class="st-count">' + r.count + '</span></div>';
        }).join('') +
      '</div>' +
      '<div class="tiny muted mt-12">Financial impact of open signals: <b>' + App.money(impact) + '</b></div>'
    );
  }

  /* ------------------------------------------------------------ calendar -- */
  function renderCalendar(alerts) {
    var byDate = {};
    D.events.forEach(function (e) {
      var dt = D.iso(D.addDays(D.weekStart, (e.week - 1) * 7 + e.day));
      (byDate[dt] = byDate[dt] || []).push(e.type);
    });
    alerts.forEach(function (a) {
      if (!a.date || a.status !== 'open') return;
      var type = a.severity === 'critical' ? 'red' : 'amber';
      (byDate[a.date] = byDate[a.date] || []).push(type);
    });

    var cells = [];
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (d) {
      cells.push('<div class="cal-dow">' + d + '</div>');
    });
    for (var i = 0; i < 42; i++) {
      var d = D.addDays(D.weekStart, i);
      var iso = D.iso(d);
      var evs = byDate[iso] || [];
      var weekend = d.getDay() === 0 || d.getDay() === 6;
      cells.push(
        '<div class="cal-cell' + (weekend ? ' weekend' : '') + (evs.length ? ' has-event' : '') + (iso === D.today ? ' today' : '') + '" title="' +
          (evs.length ? evs.join(', ') + ' on ' + D.fmtLong(iso) : D.fmtLong(iso)) + '">' +
          '<div class="d">' + d.getDate() + '</div>' +
          '<div class="mk">' + evs.slice(0, 3).map(function (t) { return '<i class="cal-dot ' + t + '"></i>'; }).join('') + '</div>' +
        '</div>'
      );
    }
    App.html('riskCalendar', cells.join(''));
  }

  /* -------------------------------------------------------------- alerts -- */
  function renderAlerts(alerts) {
    App.html('alertList', alerts.map(function (a) {
      var stLabel = a.status === 'resolved' ? 'Resolved' : a.status === 'snoozed' ? 'Snoozed' : 'Open';
      return '<div class="alert-item ' + a.severity + (a.status === 'resolved' ? ' resolved' : '') + '" id="alert-' + a.id + '">' +
        '<div class="sev"></div>' +
        '<div class="alert-main">' +
          '<div class="alert-head">' +
            '<span class="sev-pill ' + a.severity + '">' + a.severity + '</span>' +
            '<span class="badge neutral">' + a.category + '</span>' +
            '<span class="badge ' + (a.status === 'resolved' ? 'green' : a.status === 'snoozed' ? 'amber' : 'blue') + '">' + stLabel + '</span>' +
          '</div>' +
          '<div class="alert-title">' + a.title + '</div>' +
          '<div class="alert-desc">' + a.desc + '</div>' +
          '<div class="alert-meta">' +
            '<div class="m"><span class="k">Expected impact</span><span class="v">' + App.money(a.impact) + '</span></div>' +
            '<div class="m"><span class="k">Expected date</span><span class="v">' + (a.date ? D.fmtDate(a.date) : 'n/a') + '</span></div>' +
            '<div class="m"><span class="k">Owner</span><span class="v">' + ownerName(a.ownerId) + '</span></div>' +
          '</div>' +
          '<div class="alert-action">' + App.icon('lightbulb') + '<span>' + a.action + '</span></div>' +
        '</div>' +
        '<div class="alert-side">' +
          '<select class="select owner-select" data-owner="' + a.id + '" aria-label="Assign owner">' +
            D.people.map(function (p) {
              return '<option value="' + p.id + '"' + (a.ownerId === p.id ? ' selected' : '') + '>' + p.name + '</option>';
            }).join('') +
          '</select>' +
          '<div class="alert-btns">' +
            '<button class="btn xs ghost" data-details="' + a.id + '">Details</button>' +
            (a.status !== 'resolved' ? '<button class="btn xs" data-snooze="' + a.id + '">' + (a.status === 'snoozed' ? 'Unsnooze' : 'Snooze') + '</button>' : '') +
            '<button class="btn xs ' + (a.status === 'resolved' ? '' : 'primary') + '" data-resolve="' + a.id + '">' +
              (a.status === 'resolved' ? 'Reopen' : 'Resolve') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join(''));
    App.refreshIcons();
  }

  /* --------------------------------------------------------------- view -- */
  App.renderRisk = function () {
    var alerts = list();
    renderSummary(alerts);
    renderCalendar(alerts);
    renderAlerts(alerts);
  };

  /* ------------------------------------------------------------ bindings -- */
  App.initRisk = function () {
    q('alertList').addEventListener('click', function (e) {
      var resolve = e.target.closest('[data-resolve]');
      var snooze = e.target.closest('[data-snooze]');
      var details = e.target.closest('[data-details]');
      if (!resolve && !snooze && !details) return;
      var id = (resolve || snooze || details).dataset.resolve ||
        (resolve || snooze || details).dataset.snooze ||
        (resolve || snooze || details).dataset.details;
      var current = (App.state.alertState[id] || {}).status || 'open';
      var next = App.state.alertState[id] || {};

      if (resolve) {
        next.status = current === 'resolved' ? 'open' : 'resolved';
        App.toast(next.status === 'resolved' ? 'Alert resolved' : 'Alert reopened', next.status === 'resolved' ? 'success' : '');
      } else if (snooze) {
        next.status = current === 'snoozed' ? 'open' : 'snoozed';
        App.toast(next.status === 'snoozed' ? 'Alert snoozed for 24 hours' : 'Alert unsnoozed', '');
      } else if (details) {
        var a = list().filter(function (x) { return x.id === id; })[0];
        App.modal({
          title: a.title,
          sub: a.category + ' · ' + a.severity.toUpperCase() + ' · owner ' + ownerName(a.ownerId),
          size: 'lg',
          body:
            '<p>' + a.desc + '</p>' +
            '<div class="alert-meta">' +
              '<div class="m"><span class="k">Expected impact</span><span class="v">' + App.money(a.impact) + '</span></div>' +
              '<div class="m"><span class="k">Expected date</span><span class="v">' + (a.date ? D.fmtLong(a.date) : 'n/a') + '</span></div>' +
              '<div class="m"><span class="k">Status</span><span class="v">' + a.status + '</span></div>' +
            '</div>' +
            '<div class="alert-action mt-16">' + App.icon('lightbulb') + '<span>' + a.action + '</span></div>' +
            '<div class="disclaimer mt-16">Impact is derived from the 13-week liquidity model, not a live banking feed.</div>'
        });
        return;
      }

      App.state.alertState[id] = next;
      App.save();
      App.renderAll();
    });

    q('alertList').addEventListener('change', function (e) {
      var sel = e.target.closest('[data-owner]');
      if (!sel) return;
      var id = sel.dataset.owner;
      App.state.alertState[id] = Object.assign({}, App.state.alertState[id], { ownerId: sel.value });
      App.save();
      App.renderAll();
      App.toast('Owner reassigned', 'success', ownerName(sel.value));
    });

    q('riskExport').innerHTML = App.icon('download') + 'Export';
    q('riskExport').addEventListener('click', function () {
      App.csv('liquidity-alerts-' + D.today + '.csv',
        ['Severity', 'Title', 'Category', 'Impact', 'Date', 'Owner', 'Status', 'Action'],
        list().map(function (a) {
          return [a.severity, a.title, a.category, Math.round(a.impact || 0), a.date || '',
            ownerName(a.ownerId), a.status, a.action];
        }));
    });

    q('riskPolicy').innerHTML = App.icon('shield') + 'Policy thresholds';
    q('riskPolicy').addEventListener('click', function () {
      var m = C.buildWeeks({ entityId: App.state.entityId, assumptions: App.state.assumptions });
      App.modal({
        title: 'Liquidity policy thresholds',
        sub: 'Applied to every forecast and alert in this workspace',
        body:
          '<div class="summary-tiles">' +
            '<div class="st-row"><span class="st-name">Minimum operating cash (policy floor)</span><span class="st-count">' + App.money(m.minCash) + '</span></div>' +
            '<div class="st-row"><span class="st-name">Warning buffer (monitor threshold)</span><span class="st-count">' + App.money(m.buffer) + '</span></div>' +
            '<div class="st-row"><span class="st-name">Undrawn committed facilities</span><span class="st-count">' + App.money(m.undrawn) + '</span></div>' +
            '<div class="st-row"><span class="st-name">Total available liquidity</span><span class="st-count">' + App.money(m.opening + m.undrawn) + '</span></div>' +
          '</div>' +
          '<div class="disclaimer mt-16">Thresholds are fixed for this workspace. Changing the entity scope scales the floor proportionally.</div>'
      });
    });
  };
})(window);

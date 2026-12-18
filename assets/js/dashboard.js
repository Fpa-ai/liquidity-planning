/* ==========================================================================
   FPA AI — Liquidity Planning · dashboard view
   ========================================================================== */
(function (root) {
  'use strict';
  var App = root.TQLApp;
  var D = root.TQLData;
  var C = root.TQLCalc;
  var Charts = root.TQLCharts;
  var q = App.q;

  /* -------------------------------------------------------- orchestrator -- */
  App.renderAll = function () {
    var s = C.summary(App.state.entityId, App.state.assumptions);
    App.set('stLiqValue', App.money(s.liquidity));
    var pill = q('stLiq');
    if (pill) pill.className = 'st-liq ' + (s.status === 'critical' ? 'critical' : s.status === 'monitor' ? 'warn' : '');
    var ent = C.entity(App.state.entityId);
    App.set('scopeChip', ent ? ent.short : 'All entities');
    App.set('asOfLabel', 'as at ' + D.todayLong);

    renderDashboard();
    if (App.renderForecast) App.renderForecast();
    if (App.renderRisk) App.renderRisk();
    if (root.TQLCopilot && root.TQLCopilot.refreshContext) root.TQLCopilot.refreshContext();

    var unread = C.alerts(App.state.entityId, App.state.assumptions).filter(function (a) {
      return a.status === 'open' && App.state.notificationsRead.indexOf(a.id) < 0;
    }).length;
    var badge = q('notifCount');
    if (badge) { badge.textContent = unread || ''; badge.style.display = unread ? '' : 'none'; }
  };

  /* -------------------------------------------------------------- metrics -- */
  function metricCard(o) {
    return '<div class="pm">' +
      '<div class="pm-label">' + o.label +
        '<span class="pm-info" title="' + o.tip + '">' + App.icon('info') + '</span></div>' +
      '<div class="pm-value' + (o.small ? ' small' : '') + '">' + o.value + '</div>' +
      '<div class="pm-meta">' +
        '<span class="pm-delta ' + o.dir + '">' +
          App.icon(o.dir === 'up' ? 'arrow-up-right' : o.dir === 'down' ? 'arrow-down-right' : 'minus') + ' ' + o.delta +
        '</span><span>' + o.meta + '</span>' +
      '</div>' +
      (o.bar ? '<div class="pm-bar"><i style="width:' + o.bar + '%;background:' + o.barColor + '"></i></div>' : '') +
      '<div class="pm-foot">' + o.foot + '</div>' +
    '</div>';
  }

  function renderKpis() {
    var k = C.kpis(App.state.entityId, App.state.assumptions);
    var m = k.model;
    var h = C.health(App.state.entityId, App.state.assumptions);
    var util = k.liquidity ? Math.round((k.liquidity - k.undrawn) / k.liquidity * 100) : 0;

    var cards = [
      { label: 'Total available cash', value: App.money(k.cash), dir: k.cashDelta >= 0 ? 'up' : 'down',
        delta: App.pct(k.cashDelta), meta: 'vs prior week',
        tip: 'Unrestricted operating cash across all bank accounts in scope.',
        bar: util, barColor: 'var(--blue)',
        foot: 'Held across ' + D.banks.length + ' banking relationships' },
      { label: 'Undrawn facilities', value: App.money(k.undrawn), dir: 'flat',
        delta: '75% drawn', meta: 'of committed lines',
        tip: 'Committed but undrawn revolving and term facilities available on demand.',
        bar: 75, barColor: 'var(--amber)',
        foot: 'Available within 2 business days' },
      { label: 'Total liquidity', value: App.money(k.liquidity), dir: 'up',
        delta: App.pct(k.liquidityDelta), meta: 'vs prior week',
        tip: 'Available liquidity = available cash + undrawn credit facilities.',
        bar: Math.max(4, Math.min(100, Math.round((k.liquidity - k.minCash) / k.liquidity * 100))), barColor: 'var(--green)',
        foot: App.money(k.liquidity - k.minCash) + ' above the policy floor' },
      { label: 'Minimum cash floor', value: App.money(k.minCash), dir: 'flat',
        delta: 'Policy', meta: 'board-approved',
        tip: 'Board-approved minimum operating cash buffer that must be maintained.',
        bar: Math.round(k.minCash / Math.max(1, k.liquidity) * 100), barColor: 'var(--amber)',
        foot: 'Warning buffer at ' + App.money(m.buffer) },
      { label: 'Coverage ratio', value: k.lcr.toFixed(2) + 'x', dir: k.lcrDelta >= 0 ? 'up' : 'down',
        delta: App.pct(k.lcrDelta), meta: 'vs prior week', small: true,
        tip: 'Available liquidity divided by expected net outflows over the next 30 days.',
        bar: Math.min(100, Math.round(k.lcr / 3 * 100)), barColor: 'var(--teal)',
        foot: (h.runway === null ? 'Runway beyond 90 days' : 'Runway ' + h.runway + ' days') }
    ];
    App.html('kpiGrid', cards.map(metricCard).join(''));
    App.html('positionStatus',
      '<span class="status-pill ' + h.status + '"><span class="d"></span>' + h.statusText + '</span>');
    App.refreshIcons();
  }

  /* -------------------------------------------------------- trend chart -- */
  function renderTrend() {
    var m = C.buildWeeks({ entityId: App.state.entityId, assumptions: App.state.assumptions });
    var daily = C.buildDaily(m, App.state.trendRange);
    var labels = daily.map(function (d) { return d.day === 0 ? 'Today' : D.fmtDate(d.date); });
    var cash = daily.map(function (d) { return d.cash; });
    var liq = daily.map(function (d) { return d.liquidity; });

    var bands = [], start = null;
    daily.forEach(function (d, i) {
      if (d.cash < m.minCash && start === null) start = i;
      if ((d.cash >= m.minCash || i === daily.length - 1) && start !== null) {
        bands.push({ from: start, to: i });
        start = null;
      }
    });

    Charts.create('trendChart', {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          { label: 'Available cash', data: cash, borderColor: '#3267E9', backgroundColor: 'rgba(50,103,233,.12)',
            fill: 'origin', borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: .3 },
          { label: 'Cash + facilities', data: liq, borderColor: '#14B8A6', borderWidth: 1.6,
            borderDash: [5, 4], fill: false, pointRadius: 0, tension: .3 }
        ]
      },
      options: {
        plugins: { breachBands: { bands: bands }, thresholdLine: { value: m.minCash, label: 'Minimum cash ' + App.money(m.minCash) } },
        scales: { y: { ticks: { maxTicksLimit: 6 } } }
      }
    });

    App.html('trendLegend',
      '<span class="lg"><i class="sw" style="background:#3267E9"></i>Available cash</span>' +
      '<span class="lg"><i class="sw line" style="background:#14B8A6"></i>Cash + facilities</span>' +
      '<span class="lg"><i class="sw line" style="background:#E34D59"></i>Minimum cash threshold</span>' +
      (bands.length ? '<span class="lg ml-auto"><i class="sw" style="background:rgba(227,77,89,.18)"></i>Below threshold</span>' : '')
    );

    App.html('trendNote',
      App.icon('info') + '<span>' +
      (m.firstBreach
        ? 'Projected cash first dips below the floor in <b>' + m.firstBreach.label + ' (' + D.fmtDate(m.firstBreach.end) + ')</b>; lowest point <b>' + App.money(m.lowest.closing) + '</b>.'
        : 'Cash stays above the minimum threshold across the selected horizon.') + '</span>'
    );
    App.refreshIcons();
  }

  /* --------------------------------------------------------- flows chart -- */
  function flowSeries() {
    var m = C.buildWeeks({ entityId: App.state.entityId, assumptions: App.state.assumptions });
    var months = App.state.flowMode === 'monthly';
    if (!months) {
      return {
        labels: m.weeks.map(function (w) { return w.label; }),
        data: {
          collections: m.weeks.map(function (w) { return w.parts.collections; }),
          supplier: m.weeks.map(function (w) { return w.parts.supplier; }),
          payroll: m.weeks.map(function (w) { return w.parts.payroll; }),
          opex: m.weeks.map(function (w) { return w.parts.opex; }),
          tax: m.weeks.map(function (w) { return w.parts.tax; })
        }
      };
    }
    var buckets = {}, order = [];
    m.weeks.forEach(function (w) {
      var d = D.parse(w.start);
      var key = d.getFullYear() + '-' + d.getMonth();
      if (!buckets[key]) {
        buckets[key] = { label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          collections: 0, supplier: 0, payroll: 0, opex: 0, tax: 0 };
        order.push(key);
      }
      ['collections', 'supplier', 'payroll', 'opex', 'tax'].forEach(function (k) {
        buckets[key][k] += w.parts[k];
      });
    });
    var data = { collections: [], supplier: [], payroll: [], opex: [], tax: [] };
    order.forEach(function (k) {
      ['collections', 'supplier', 'payroll', 'opex', 'tax'].forEach(function (key) {
        data[key].push(buckets[k][key]);
      });
    });
    return { labels: order.map(function (k) { return buckets[k].label; }), data: data };
  }

  function renderFlows() {
    var s = flowSeries();
    Charts.create('flowChart', {
      type: 'bar',
      data: {
        labels: s.labels,
        datasets: [
          { label: 'Collections', data: s.data.collections, backgroundColor: '#3267E9', borderRadius: 3, maxBarThickness: 18 },
          { label: 'Supplier payments', data: s.data.supplier, backgroundColor: '#E34D59', borderRadius: 3, maxBarThickness: 18 },
          { label: 'Payroll', data: s.data.payroll, backgroundColor: '#F4A62A', borderRadius: 3, maxBarThickness: 18 },
          { label: 'Operating expenses', data: s.data.opex, backgroundColor: '#94A3B8', borderRadius: 3, maxBarThickness: 18 },
          { label: 'Tax', data: s.data.tax, backgroundColor: '#7C5CE0', borderRadius: 3, maxBarThickness: 18 }
        ]
      },
      options: { scales: { x: { stacked: false }, y: { stacked: false, ticks: { maxTicksLimit: 6 } } } }
    });

    App.html('flowLegend',
      '<span class="lg"><i class="sw" style="background:#3267E9"></i>Collections</span>' +
      '<span class="lg"><i class="sw" style="background:#E34D59"></i>Suppliers</span>' +
      '<span class="lg"><i class="sw" style="background:#F4A62A"></i>Payroll</span>' +
      '<span class="lg"><i class="sw" style="background:#94A3B8"></i>Opex</span>' +
      '<span class="lg"><i class="sw" style="background:#7C5CE0"></i>Tax</span>'
    );
  }

  /* ------------------------------------------------------- distribution -- */
  function renderDistribution() {
    var rows = C.distribution(App.state.distMode, App.state.entityId);
    var total = rows.reduce(function (s, r) { return s + r.value; }, 0) || 1;
    Charts.create('distChart', {
      type: 'doughnut',
      data: {
        labels: rows.map(function (r) { return r.name; }),
        datasets: [{
          data: rows.map(function (r) { return r.value; }),
          backgroundColor: rows.map(function (r) { return r.color; }),
          borderWidth: 2,
          borderColor: getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#fff',
          hoverOffset: 5
        }]
      },
      options: {
        cutout: '68%',
        scales: { x: { display: false }, y: { display: false } },
        plugins: {
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var pct = ctx.parsed / total * 100;
                return ' ' + ctx.label + ': ' + App.money(ctx.parsed) + ' (' + pct.toFixed(1) + '%)';
              }
            }
          }
        }
      }
    });

    App.html('distLegend', rows.map(function (r) {
      var pct = (r.value / total * 100).toFixed(1);
      return '<div class="dl-row">' +
        '<span class="dl-sw" style="background:' + r.color + '"></span>' +
        '<span class="dl-name">' + r.name + '</span>' +
        '<span class="dl-val">' + App.money(r.value) + '</span>' +
        '<span class="dl-pct">' + pct + '%</span>' +
      '</div>';
    }).join(''));
  }

  /* -------------------------------------------------------------- health -- */
  function renderHealth() {
    var h = C.health(App.state.entityId, App.state.assumptions);
    App.html('healthStatus',
      '<span class="status-pill ' + h.status + '"><span class="d"></span>' + h.statusText + '</span>');

    var tiles = [
      { l: 'Lowest projected liquidity', v: App.money(h.lowest), s: 'Across the 13-week horizon' },
      { l: 'Date of lowest point', v: D.fmtDate(h.lowestDate), s: h.model.lowest.label + ' · week ending' },
      { l: 'Funding headroom', v: App.money(h.headroom), s: 'Liquidity less minimum requirement' },
      { l: 'Cash runway', v: h.runwayLabel, s: 'Until cash falls below the floor' },
      { l: 'Funding required', v: App.money(h.model.requiredFunding), s: 'To stay above the policy floor' }
    ];
    App.html('healthGrid', tiles.map(function (t) {
      return '<div class="hg"><div class="l">' + t.l + '</div><div class="v">' + t.v + '</div><div class="s">' + t.s + '</div></div>';
    }).join(''));

    App.html('healthNote',
      '<div class="ic">' + App.icon('sparkles') + '</div>' +
      '<div class="txt"><span class="lbl">AI liquidity assessment</span>' + h.note + '</div>'
    );
    App.refreshIcons();
  }

  /* --------------------------------------------------------- view driver -- */
  function renderDashboard() {
    renderKpis();
    renderTrend();
    renderFlows();
    renderDistribution();
    renderHealth();
  }

  /* ------------------------------------------------------------ bindings -- */
  App.initDashboard = function () {
    q('trendRange').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      App.state.trendRange = parseInt(b.dataset.range, 10);
      App.save();
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderTrend();
    });

    q('flowRange').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      App.state.flowMode = b.dataset.mode;
      App.save();
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderFlows();
    });

    q('distMode').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      App.state.distMode = b.dataset.mode;
      App.save();
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
      renderDistribution();
    });

    q('dashExport').innerHTML = App.icon('download') + 'Export';
    q('dashExport').addEventListener('click', function () {
      var s = C.summary(App.state.entityId, App.state.assumptions);
      App.csv('liquidity-overview-' + D.today + '.csv',
        ['Metric', 'Value', 'Note'],
        [
          ['Available cash', Math.round(s.cash), 'Unrestricted balances'],
          ['Undrawn facilities', Math.round(s.undrawn), 'Committed undrawn'],
          ['Total liquidity', Math.round(s.liquidity), 'Cash + facilities'],
          ['Minimum cash', Math.round(s.minCash), 'Policy floor'],
          ['Lowest projected cash', Math.round(s.lowest), s.lowestLabel],
          ['Funding required', Math.round(s.requiredFunding), 'To stay above the floor'],
          ['Cash runway', s.runway === null ? 'Beyond 90 days' : s.runway + ' days', 'Days to breach'],
          ['Health status', s.status, 'Computed from the 13-week model']
        ]);
    });

    q('dashReport').innerHTML = App.icon('file-text') + 'Summary';
    q('dashReport').addEventListener('click', function () {
      var h = C.health(App.state.entityId, App.state.assumptions);
      var m = h.model;
      App.modal({
        title: 'Liquidity summary for the CFO',
        sub: 'Generated from the 13-week model · ' + D.todayLong,
        size: 'lg',
        body:
          '<div class="ai-note"><div class="ic">' + App.icon('sparkles') + '</div>' +
            '<div class="txt"><span class="lbl">Executive read</span>' + h.note + '</div></div>' +
          '<h3 class="mt-16">Position</h3>' +
          '<ul class="ans-list">' +
            '<li>Available liquidity of <b>' + App.money(m.opening + m.undrawn) + '</b> against a <b>' + App.money(m.minCash) + '</b> floor.</li>' +
            '<li>Lowest projected closing cash: <b>' + App.money(m.lowest.closing) + '</b> in ' + m.lowest.label + ' (' + D.fmtDate(m.lowest.end) + ').</li>' +
            '<li>Funding required to stay above the floor: <b>' + App.money(m.requiredFunding) + '</b>.</li>' +
            '<li>Cash runway: <b>' + h.runwayLabel + '</b>.</li>' +
          '</ul>' +
          '<h3 class="mt-16">Recommended next steps</h3>' +
          '<ul class="ans-list">' +
            '<li>Accelerate collections on the five largest overdue accounts.</li>' +
            '<li>Stage the next payroll from the operating account and confirm the funding date.</li>' +
            '<li>Hold ' + App.money(m.undrawn) + ' of undrawn facilities as contingency.</li>' +
          '</ul>',
        footer: '<button class="btn sm" id="printReport">' + App.icon('printer') + 'Print</button>'
      });
      q('printReport').addEventListener('click', function () { window.print(); });
    });
  };
})(window);

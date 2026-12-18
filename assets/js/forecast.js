/* ==========================================================================
   FPA AI — Liquidity Planning · 13-week forecast view
   ========================================================================== */
(function (root) {
  'use strict';
  var App = root.TQLApp;
  var D = root.TQLData;
  var C = root.TQLCalc;
  var Charts = root.TQLCharts;
  var q = App.q;

  function model() {
    return C.buildWeeks({ entityId: App.state.entityId, assumptions: App.state.assumptions });
  }

  /* ------------------------------------------------------------- chart -- */
  function renderForecastChart(m) {
    var labels = m.weeks.map(function (w) { return w.label; });
    var bands = [];
    m.weeks.forEach(function (w, i) { if (w.status === 'critical') bands.push({ from: i, to: i + 1 }); });

    Charts.create('fcChart', {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          { label: 'Projected closing cash', data: m.weeks.map(function (w) { return w.closing; }),
            borderColor: '#3267E9', backgroundColor: 'rgba(50,103,233,.10)', fill: 'origin',
            borderWidth: 2.2, tension: .28, pointRadius: 3, pointHoverRadius: 5,
            pointBackgroundColor: '#3267E9', pointBorderColor: '#fff', pointBorderWidth: 1.5 },
          { label: 'Cash + credit facilities', data: m.weeks.map(function (w) { return w.closing + m.undrawn; }),
            borderColor: '#14B8A6', borderWidth: 1.6, borderDash: [5, 4], fill: false,
            pointRadius: 0, tension: .28 }
        ]
      },
      options: {
        plugins: {
          breachBands: { bands: bands },
          thresholdLine: { value: m.minCash, label: 'Floor ' + App.money(m.minCash) }
        },
        scales: { y: { ticks: { maxTicksLimit: 6 } } }
      }
    });

    App.html('fcLegend',
      '<span class="lg"><i class="sw" style="background:#3267E9"></i>Closing cash</span>' +
      '<span class="lg"><i class="sw line" style="background:#14B8A6"></i>Cash + facilities</span>' +
      '<span class="lg"><i class="sw line" style="background:#E34D59"></i>Minimum threshold</span>' +
      '<span class="lg ml-auto">Shaded = below threshold</span>'
    );

    App.html('fcBreachChip', m.breachCount
      ? m.breachCount + ' week' + (m.breachCount === 1 ? '' : 's') + ' below floor'
      : 'No breach in 13 weeks');
    var chip = q('fcBreachChip');
    if (chip) chip.className = 'badge ' + (m.breachCount ? 'red' : 'green');
  }

  /* -------------------------------------------------------------- table -- */
  function renderTable(m) {
    App.html('fcBody', m.weeks.map(function (w) {
      var cls = w.status === 'critical' ? 'is-breach' : (w.index === 1 ? 'is-current' : '');
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' +
        '<td><b>' + w.label + '</b><div class="tiny muted">' + D.fmtDate(w.start) + ' – ' + D.fmtDate(w.end) + '</div></td>' +
        '<td class="num">' + App.money(w.opening) + '</td>' +
        '<td class="num" style="color:var(--green)">+' + App.money(w.inflows) + '</td>' +
        '<td class="num" style="color:var(--red)">-' + App.money(w.outflows) + '</td>' +
        '<td class="num">' + (w.net >= 0 ? '+' : '') + App.money(w.net) + '</td>' +
        '<td class="num"><b>' + App.money(w.closing) + '</b></td>' +
        '<td class="num">' + App.money(w.threshold) + '</td>' +
        '<td><span class="status-pill ' + w.status + '"><span class="d"></span>' +
          (w.status === 'healthy' ? 'Healthy' : w.status === 'monitor' ? 'Monitor' : 'Critical') + '</span></td>' +
      '</tr>';
    }).join(''));

    App.set('fcTableNote', 'Closing = opening + inflows − outflows · ' + m.weeks.length + ' weeks');
  }

  /* ------------------------------------------------------- assumptions -- */
  var ASSUMP = [
    { key: 'collectionsPct', label: 'Expected customer collections', hint: 'Weekly receipts vs plan', min: 60, max: 130, unit: '%' },
    { key: 'supplierPct', label: 'Supplier payments', hint: 'Planned supplier settlements', min: 60, max: 140, unit: '%' },
    { key: 'payrollPct', label: 'Payroll costs', hint: 'Bi-weekly payroll runs', min: 60, max: 140, unit: '%' },
    { key: 'opexPct', label: 'Operating expenses', hint: 'Rent, utilities, admin, SaaS', min: 60, max: 140, unit: '%' },
    { key: 'taxPct', label: 'Tax payments', hint: 'Quarterly corporate and indirect tax', min: 0, max: 160, unit: '%' }
  ];

  function renderAssumptions() {
    var a = App.state.assumptions;
    App.html('assumptionBody',
      ASSUMP.map(function (f) {
        var v = a[f.key];
        return '<div class="range-row">' +
          '<div class="slider-head"><div class="sl-label">' + f.label + '</div>' +
            '<div class="sl-value" id="val-' + f.key + '">' + v + f.unit + '</div></div>' +
          '<input type="range" min="' + f.min + '" max="' + f.max + '" step="1" value="' + v + '" data-assump="' + f.key + '">' +
          '<div class="slider-scale"><span>' + f.min + '%</span><span class="tiny muted">' + f.hint + '</span><span>' + f.max + '%</span></div>' +
        '</div>';
      }).join('') +
      '<div class="assump-row mt-12">' +
        '<div><div class="ar-label">Additional financing</div>' +
          '<div class="ar-hint">New debt or equity inflow, received in week 1 ($M)</div></div>' +
        '<input class="input sm" id="assumpFinancing" type="number" min="0" max="50" step="0.5" value="' + (a.financing / 1e6).toFixed(1) + '">' +
      '</div>' +
      '<div class="tiny muted mt-12">Changes recalculate the whole forecast instantly.</div>'
    );
  }

  /* ---------------------------------------------------------- simulator -- */
  var SIM = [
    { key: 'collectionsDrop', label: 'Collections decrease', min: 0, max: 50, unit: '%' },
    { key: 'delayDays', label: 'Customer payment delay', min: 0, max: 40, unit: ' days' },
    { key: 'supplierInc', label: 'Supplier payments increase', min: 0, max: 40, unit: '%' },
    { key: 'payrollInc', label: 'Payroll increase', min: 0, max: 25, unit: '%' },
    { key: 'financing', label: 'Additional financing', min: 0, max: 10, unit: 'M' }
  ];

  function simOverrides() {
    var s = App.state.sim;
    return {
      collectionsPct: 100 - s.collectionsDrop,
      delayDays: s.delayDays,
      supplierPct: 100 + s.supplierInc,
      payrollPct: 100 + s.payrollInc,
      financing: s.financing * 1e6
    };
  }

  function renderSim() {
    App.html('simControls', SIM.map(function (f) {
      var v = App.state.sim[f.key];
      return '<div class="range-row">' +
        '<div class="slider-head"><div class="sl-label">' + f.label + '</div>' +
          '<div class="sl-value" id="simval-' + f.key + '">' + (f.key === 'financing' ? '$' + v.toFixed(1) + 'M' : v + f.unit) + '</div></div>' +
        '<input type="range" min="' + f.min + '" max="' + f.max + '" step="' + (f.key === 'financing' ? '0.5' : '1') + '" value="' + v + '" data-sim="' + f.key + '">' +
      '</div>';
    }).join(''));

    var r = C.simulate(simOverrides(), App.state.entityId, App.state.assumptions);
    var b = r.base, s = r.scenario;
    var rows = [
      ['Lowest cash balance', App.money(b.lowest.closing), App.money(s.lowest.closing), r.deltaLowest, 'down'],
      ['First threshold breach',
        b.firstBreach ? D.fmtDate(b.firstBreach.end) : 'None',
        s.firstBreach ? D.fmtDate(s.firstBreach.end) : 'None', null, 'na'],
      ['Required funding', App.money(b.requiredFunding), App.money(s.requiredFunding), r.deltaFunding, 'up'],
      ['Ending cash (week 13)', App.money(b.ending), App.money(s.ending), r.deltaEnding, 'down']
    ];

    App.html('simCompare',
      '<div class="sc-row head"><span>Metric</span><span class="sc-val base">Current</span><span class="sc-val">Scenario</span><span class="sc-delta">Δ</span></div>' +
      rows.map(function (r) {
        var d = r[3];
        var txt = d === null ? '' : d === 0 ? '—' : (d > 0 ? '+' : '-') + App.money(Math.abs(d));
        var cls = d === null || d === 0 ? 'zero' : (r[4] === 'up' ? (d > 0 ? 'neg' : 'pos') : (d > 0 ? 'pos' : 'neg'));
        return '<div class="sc-row"><span class="sc-label">' + r[0] + '</span>' +
          '<span class="sc-val base">' + r[1] + '</span>' +
          '<span class="sc-val">' + r[2] + '</span>' +
          '<span class="sc-delta ' + cls + '">' + txt + '</span></div>';
      }).join('')
    );

    App.set('simChip', App.state.simApplied ? 'Applied to forecast' : 'Not applied');
    var c = q('simChip');
    if (c) c.className = 'badge ' + (App.state.simApplied ? 'blue' : 'neutral');
  }

  /* --------------------------------------------------------------- view -- */
  App.renderForecast = function () {
    var m = model();
    App.set('fcScenarioChip', App.state.simApplied ? 'Scenario applied' : 'Base case');
    var chip = q('fcScenarioChip');
    if (chip) chip.className = 'badge ' + (App.state.simApplied ? 'blue' : 'neutral');
    renderForecastChart(m);
    renderTable(m);
    renderSim();
  };

  /* ------------------------------------------------------------ bindings -- */
  App.initForecast = function () {
    renderAssumptions();
    renderSim();

    q('assumptionBody').addEventListener('input', function (e) {
      var t = e.target;
      if (t.dataset && t.dataset.assump) {
        App.state.assumptions[t.dataset.assump] = parseFloat(t.value);
        var label = q('val-' + t.dataset.assump);
        if (label) label.textContent = t.value + '%';
        App.save();
        App.renderAll();
      }
      if (t.id === 'assumpFinancing') {
        App.state.assumptions.financing = (parseFloat(t.value) || 0) * 1e6;
        App.save();
        App.renderAll();
      }
    });

    q('simControls').addEventListener('input', function (e) {
      var t = e.target;
      if (!t.dataset || !t.dataset.sim) return;
      App.state.sim[t.dataset.sim] = parseFloat(t.value);
      var label = q('simval-' + t.dataset.sim);
      if (label) {
        var v = App.state.sim[t.dataset.sim];
        label.textContent = t.dataset.sim === 'financing' ? '$' + v.toFixed(1) + 'M' :
          v + (t.dataset.sim === 'delayDays' ? ' days' : '%');
      }
      App.save();
      renderSim();
    });

    q('fcReset').innerHTML = App.icon('rotate-ccw') + 'Reset assumptions';
    q('fcReset').addEventListener('click', function () {
      App.state.assumptions = Object.assign({}, D.defaults);
      App.state.simApplied = false;
      App.save();
      renderAssumptions();
      App.renderAll();
      App.toast('Assumptions reset', 'success', 'Forecast restored to the base case.');
    });

    q('fcExport').innerHTML = App.icon('download') + 'Export';
    q('fcExport').addEventListener('click', function () {
      var m = model();
      App.csv('liquidity-forecast-13-weeks-' + D.today + '.csv',
        ['Week', 'Start', 'End', 'Opening', 'Inflows', 'Outflows', 'Net movement', 'Closing', 'Threshold', 'Status'],
        m.weeks.map(function (w) {
          return [w.label, w.start, w.end, Math.round(w.opening), Math.round(w.inflows),
            Math.round(w.outflows), Math.round(w.net), Math.round(w.closing),
            Math.round(w.threshold), w.status];
        }));
    });

    q('simApply').addEventListener('click', function () {
      App.state.assumptions = Object.assign({}, App.state.assumptions, simOverrides());
      App.state.simApplied = true;
      App.save();
      renderAssumptions();
      App.renderAll();
      App.toast('Scenario applied', 'success', 'Forecast now runs with the simulator overrides.');
    });

    q('simReset').addEventListener('click', function () {
      App.state.sim = { collectionsDrop: 0, delayDays: 0, supplierInc: 0, payrollInc: 0, financing: 0 };
      App.save();
      renderSim();
      App.toast('Simulator cleared', '');
    });
  };
})(window);

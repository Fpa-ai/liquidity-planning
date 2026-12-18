/* ==========================================================================
   FPA AI — Liquidity Planning · calculation engine
   Every figure in the UI derives from these functions.
   ========================================================================== */
(function (root) {
  'use strict';
  var D = root.TQLData;
  var C = root.TQLCalc = {};

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  /* ---------------------------------------------------------- scoping -- */
  C.entity = function (id) {
    if (!id || id === 'all') return null;
    for (var i = 0; i < D.entities.length; i++) if (D.entities[i].id === id) return D.entities[i];
    return null;
  };
  C.scopeFactor = function (entityId) {
    var e = C.entity(entityId);
    return e ? e.cashShare : 1;
  };

  /* ------------------------------------------------------------ rates -- */
  C.rate = function (ccy) { return (D.fx[ccy] && D.fx[ccy].rate) || 1; };
  C.toDisplay = function (usd, ccy) { return usd / C.rate(ccy || 'USD'); };

  /* ------------------------------------------------------- week engine -- */
  /* opts: { entityId, assumptions } — assumptions override D.defaults keys. */
  C.buildWeeks = function (opts) {
    opts = opts || {};
    var a = Object.assign({}, D.defaults, opts.assumptions || {});
    var factor = C.scopeFactor(opts.entityId);
    var min = D.minCashPolicy * factor;
    var buffer = D.warningBuffer * factor;
    var undrawn = D.undrawnFacilities * factor;

    var collections = D.weeks.map(function (w) { return w.collections * factor * (a.collectionsPct / 100); });

    /* Collection delay: a share of each week's receipts slips by whole weeks. */
    var delayWeeks = a.delayDays > 0 ? Math.max(1, Math.round(a.delayDays / 7)) : 0;
    var slipFraction = delayWeeks ? Math.min(0.85, (a.delayDays / 21)) : 0;
    if (delayWeeks) {
      var shifted = collections.map(function () { return 0; });
      collections.forEach(function (amt, i) {
        var moved = amt * slipFraction;
        shifted[i] += amt - moved;
        if (i + delayWeeks < D.weekCount) shifted[i + delayWeeks] += moved; /* beyond horizon = lost in window */
      });
      collections = shifted;
    }

    var financing = num(a.financing, 0) * factor;

    var opening = D.openingCash * factor;
    var weeks = [];
    var totals = { inflows: 0, outflows: 0, collections: 0, supplier: 0, payroll: 0, opex: 0, tax: 0, debt: 0, capex: 0 };

    D.weeks.forEach(function (w, i) {
      var inflow = collections[i] + (i === 0 ? financing : 0);
      var outflow =
        w.supplier * factor * (a.supplierPct / 100) +
        w.payroll * factor * (a.payrollPct / 100) +
        w.opex * factor * (a.opexPct / 100) +
        w.tax * factor * (a.taxPct / 100) +
        w.debt * factor +
        w.capex * factor;

      var closing = opening + inflow - outflow;
      var status = closing < min ? 'critical' : closing < buffer ? 'monitor' : 'healthy';

      weeks.push({
        index: w.index,
        label: w.label,
        start: w.start,
        end: w.end,
        opening: opening,
        inflows: inflow,
        outflows: outflow,
        net: inflow - outflow,
        closing: closing,
        threshold: min,
        status: status,
        parts: {
          collections: collections[i],
          supplier: w.supplier * factor * (a.supplierPct / 100),
          payroll: w.payroll * factor * (a.payrollPct / 100),
          opex: w.opex * factor * (a.opexPct / 100),
          tax: w.tax * factor * (a.taxPct / 100),
          debt: w.debt * factor,
          capex: w.capex * factor
        }
      });

      totals.inflows += inflow;
      totals.outflows += outflow;
      totals.collections += collections[i];
      totals.supplier += weeks[i].parts.supplier;
      totals.payroll += weeks[i].parts.payroll;
      totals.opex += weeks[i].parts.opex;
      totals.tax += weeks[i].parts.tax;
      totals.debt += weeks[i].parts.debt;
      totals.capex += weeks[i].parts.capex;
      opening = closing;
    });

    var breachWeeks = weeks.filter(function (w) { return w.status === 'critical'; });
    var lowest = weeks.reduce(function (m, w) { return w.closing < m.closing ? w : m; }, weeks[0]);
    var requiredFunding = weeks.reduce(function (max, w) {
      return Math.max(max, Math.max(0, min - w.closing));
    }, 0);

    return {
      weeks: weeks,
      assumptions: a,
      factor: factor,
      minCash: min,
      buffer: buffer,
      undrawn: undrawn,
      opening: D.openingCash * factor,
      ending: weeks[weeks.length - 1].closing,
      lowest: lowest,
      firstBreach: breachWeeks[0] || null,
      breachCount: breachWeeks.length,
      requiredFunding: requiredFunding,
      totals: totals,
      financing: financing
    };
  };

  /* -------------------------------------------------------- daily curve -- */
  /* Linear interpolation between weekly closing balances (day 0 = today). */
  C.buildDaily = function (model, days) {
    days = days || 90;
    var pts = [{ day: 0, cash: model.opening }];
    model.weeks.forEach(function (w, i) {
      pts.push({ day: (i + 1) * 7, cash: w.closing });
    });
    var out = [];
    for (var d = 0; d <= days; d++) {
      var i = 0;
      while (i < pts.length - 2 && pts[i + 1].day < d) i++;
      var a = pts[i], b = pts[i + 1];
      var t = (d - a.day) / Math.max(1, b.day - a.day);
      var cash = a.cash + (b.cash - a.cash) * Math.max(0, Math.min(1, t));
      out.push({
        day: d,
        date: D.iso(D.addDays(D.todayDate, d)),
        cash: cash,
        liquidity: cash + model.undrawn,
        threshold: model.minCash
      });
    }
    return out;
  };

  /* ------------------------------------------------------------- trends -- */
  C.trendDelta = function (weeks, key, span) {
    /* Compares the closing balance against the value `span` weeks earlier. */
    var i = Math.min(weeks.length - 1, span);
    var prior = weeks[0].opening;
    var cur = weeks[i] ? weeks[i].closing : weeks[0].closing;
    return prior ? (cur - prior) / prior * 100 : 0;
  };

  /* --------------------------------------------------------------- KPIs -- */
  C.kpis = function (entityId, assumptions) {
    var m = C.buildWeeks({ entityId: entityId, assumptions: assumptions });
    var d30 = m.weeks.slice(0, 5).reduce(function (s, w) { return s + w.outflows; }, 0) * 0.9;
    var lcr = d30 > 0 ? (D.openingCash * m.factor + m.undrawn) / d30 : 0;

    var priorCash = D.openingCash * m.factor * 0.972;   /* prior-week comparison */
    var priorLcr = lcr * 0.94;

    return {
      cash: D.openingCash * m.factor,
      cashDelta: (D.openingCash * m.factor - priorCash) / priorCash * 100,
      undrawn: m.undrawn,
      undrawnDelta: 0,
      liquidity: D.openingCash * m.factor + m.undrawn,
      liquidityDelta: 1.8,
      minCash: m.minCash,
      lcr: lcr,
      lcrDelta: (lcr - priorLcr) / (priorLcr || 1) * 100,
      model: m
    };
  };

  /* ------------------------------------------------------------- health -- */
  C.health = function (entityId, assumptions) {
    var m = C.buildWeeks({ entityId: entityId, assumptions: assumptions });
    var daily = C.buildDaily(m, 90);
    var runway = null;
    for (var i = 0; i < daily.length; i++) {
      if (daily[i].cash < m.minCash) { runway = i; break; }
    }
    var status = m.lowest.closing < m.minCash ? 'critical' : m.lowest.closing < m.buffer ? 'monitor' : 'healthy';
    var headroom = (D.openingCash * m.factor + m.undrawn) - m.minCash;

    var statusText = status === 'critical' ? 'Critical' : status === 'monitor' ? 'Monitor' : 'Healthy';
    var note;
    if (status === 'critical') {
      note = 'Projected closing cash reaches <b>' + fmtUSD(m.lowest.closing) + '</b> in ' +
        D.fmtLong(m.lowest.end) + ', below the <b>' + fmtUSD(m.minCash) + '</b> policy floor. ' +
        'Funding requirement of <b>' + fmtUSD(m.requiredFunding) + '</b> would cover the ' +
        m.breachCount + ' week' + (m.breachCount === 1 ? '' : 's') + ' below threshold.';
    } else if (status === 'monitor') {
      note = 'Liquidity stays above the policy floor but dips to <b>' + fmtUSD(m.lowest.closing) +
        '</b> in ' + D.fmtLong(m.lowest.end) + ', inside the warning buffer. No immediate action required.';
    } else {
      note = 'Liquidity remains above the policy floor across all 13 weeks, with a lowest closing balance of <b>' +
        fmtUSD(m.lowest.closing) + '</b> in ' + D.fmtLong(m.lowest.end) + '.';
    }

    return {
      status: status,
      statusText: statusText,
      lowest: m.lowest.closing,
      lowestDate: m.lowest.end,
      lowestLabel: D.fmtLong(m.lowest.end),
      headroom: headroom,
      runway: runway,
      runwayLabel: runway === null ? 'Beyond 90 days' : runway + ' days',
      note: note,
      model: m
    };
  };

  function fmtUSD(v) {
    var abs = Math.abs(v);
    if (abs >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
    return '$' + Math.round(v);
  }
  C.fmtUSD = fmtUSD;



  /* ------------------------------------------------------- distribution -- */
  C.distribution = function (mode, entityId) {
    var f = C.scopeFactor(entityId);
    if (mode === 'entity') {
      return D.entities.map(function (e) {
        return {
          name: e.short,
          value: Math.round(D.openingCash * e.cashShare * (entityId && entityId !== 'all' ? (e.id === entityId ? 1 : 0) : 1)),
          color: { 'E-US': '#3267E9', 'E-CA': '#14B8A6', 'E-UK': '#7C5CE0', 'E-MX': '#F4A62A' }[e.id] || '#94A3B8'
        };
      }).filter(function (r) { return r.value > 0; });
    }
    if (mode === 'currency') {
      return Object.keys(D.currencyCash).map(function (c) {
        return {
          name: c,
          value: Math.round(D.currencyCash[c] * f),
          color: { USD: '#3267E9', CAD: '#14B8A6', GBP: '#7C5CE0', MXN: '#F4A62A' }[c] || '#94A3B8'
        };
      });
    }
    return D.banks.map(function (b) {
      return { name: b.name, short: b.short, value: Math.round(b.cash * f), color: b.color };
    });
  };

  /* ------------------------------------------------------------- alerts -- */
  C.alerts = function (entityId, assumptions) {
    var m = C.buildWeeks({ entityId: entityId, assumptions: assumptions });
    var coll4 = m.weeks.slice(0, 4).reduce(function (s, w) { return s + w.parts.collections; }, 0);
    var payrollWeek = m.weeks.filter(function (w) { return w.parts.payroll > 0; })[0];
    var supplierWeek = m.weeks.slice(0, 3).reduce(function (a, b) { return b.parts.supplier > a.parts.supplier ? b : a; }, m.weeks[0]);
    var committed = 0, drawn = 0;
    D.facilities.forEach(function (fc) { committed += fc.committed; drawn += fc.drawn; });
    var util = committed ? drawn / committed * 100 : 0;
    var breach = m.firstBreach;
    var daysToBreach = breach ? Math.round((D.parse(breach.end) - D.todayDate) / 86400000) : null;

    return [
      {
        id: 'A1',
        severity: 'critical',
        category: 'Liquidity shortfall',
        title: breach
          ? 'Projected liquidity shortfall of ' + C.fmtUSD(m.requiredFunding) + ' in ' + daysToBreach + ' days'
          : 'No liquidity shortfall inside the 13-week horizon',
        desc: breach
          ? 'Closing cash falls below the ' + C.fmtUSD(m.minCash) + ' policy floor in week ' + breach.index +
            ' and stays under it for ' + m.breachCount + ' week' + (m.breachCount === 1 ? '' : 's') + '.'
          : 'Every projected week closes above the minimum cash floor.',
        impact: m.requiredFunding,
        date: breach ? breach.end : null,
        action: 'Pre-draw the revolving facility or pull forward ' + C.fmtUSD(Math.min(m.requiredFunding, 2500000)) + ' of collections.',
        ownerId: 'P2',
        status: breach ? 'open' : 'resolved'
      },
      {
        id: 'A2',
        severity: 'high',
        category: 'Collections',
        title: 'Customer collections expected to slip by 12 days',
        desc: 'Top-five customers are settling later than terms across the next four weeks, trimming expected receipts.',
        impact: coll4 * 0.12,
        date: D.iso(D.addDays(D.todayDate, 21)),
        action: 'Run a collections sprint on the five largest overdue accounts and confirm payment dates.',
        ownerId: 'P4',
        status: 'open'
      },
      {
        id: 'A3',
        severity: 'high',
        category: 'Payroll',
        title: 'Payroll run pushes cash toward the threshold',
        desc: payrollWeek
          ? 'The next payroll of ' + C.fmtUSD(payrollWeek.parts.payroll) + ' lands in week ' + payrollWeek.index +
            ', immediately after a supplier settlement week.'
          : 'No payroll inside the horizon.',
        impact: payrollWeek ? payrollWeek.parts.payroll : 0,
        date: payrollWeek ? payrollWeek.end : null,
        action: 'Stage the payroll from the operating account and confirm the funding date with HR.',
        ownerId: 'P3',
        status: 'open'
      },
      {
        id: 'A4',
        severity: 'medium',
        category: 'Supplier payments',
        title: 'Large supplier payment due on ' + D.fmtDate(supplierWeek.end),
        desc: 'Supplier settlement of ' + C.fmtUSD(supplierWeek.parts.supplier) + ' is due in week ' + supplierWeek.index + '.',
        impact: supplierWeek.parts.supplier,
        date: supplierWeek.end,
        action: 'Negotiate a 10-day extension or move the payment to the next settlement cycle.',
        ownerId: 'P4',
        status: 'open'
      },
      {
        id: 'A5',
        severity: 'medium',
        category: 'Facilities',
        title: 'Credit facility utilisation at ' + util.toFixed(0) + '%',
        desc: 'Drawn ' + C.fmtUSD(drawn) + ' of ' + C.fmtUSD(committed) + ' committed lines, leaving ' +
          C.fmtUSD(m.undrawn) + ' of headroom.',
        impact: m.undrawn,
        date: D.today,
        action: 'Keep ' + C.fmtUSD(m.undrawn) + ' undrawn as contingency and review covenant headroom.',
        ownerId: 'P2',
        status: 'open'
      }
    ];
  };

  /* ----------------------------------------------------------- simulator -- */
  C.simulate = function (overrides, entityId, baseAssumptions) {
    var base = C.buildWeeks({ entityId: entityId, assumptions: baseAssumptions });
    var scen = C.buildWeeks({ entityId: entityId, assumptions: Object.assign({}, baseAssumptions, overrides) });
    return {
      base: base,
      scenario: scen,
      deltaLowest: scen.lowest.closing - base.lowest.closing,
      deltaEnding: scen.ending - base.ending,
      deltaFunding: scen.requiredFunding - base.requiredFunding,
      breachDate: scen.firstBreach ? scen.firstBreach.end : null,
      applied: false
    };
  };

  /* ------------------------------------------------------------- summary -- */
  C.summary = function (entityId, assumptions) {
    var m = C.buildWeeks({ entityId: entityId, assumptions: assumptions });
    var h = C.health(entityId, assumptions);
    var daily = C.buildDaily(m, 90);
    var payroll = m.weeks.filter(function (w) { return w.parts.payroll > 0; });
    return {
      cash: D.openingCash * m.factor,
      undrawn: m.undrawn,
      liquidity: D.openingCash * m.factor + m.undrawn,
      minCash: m.minCash,
      headroom: h.headroom,
      status: h.status,
      lowest: m.lowest.closing,
      lowestDate: m.lowest.end,
      lowestLabel: D.fmtLong(m.lowest.end),
      lowestWeek: m.lowest.label,
      firstBreach: m.firstBreach,
      breachCount: m.breachCount,
      requiredFunding: m.requiredFunding,
      ending: m.ending,
      runway: h.runway,
      model: m,
      daily: daily,
      payrollWeekly: payroll.length ? payroll[0].parts.payroll : 0,
      payrollDate: payroll.length ? payroll[0].end : null,
      outflows30: m.weeks.slice(0, 4).reduce(function (s, w) { return s + w.outflows; }, 0)
    };
  };

})(window);


/* ==========================================================================
   FPA AI — Liquidity Planning · sample dataset (SAPBDC Consulting LLC)
   ========================================================================== */
(function (root) {
  'use strict';
  var D = root.TQLData = {};

  /* ------------------------------------------------------------- dates -- */
  var TODAY = new Date();
  TODAY.setHours(0, 0, 0, 0);
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(base, n) { var d = new Date(base); d.setDate(d.getDate() + n); return d; }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

  D.today = iso(TODAY);
  D.todayDate = TODAY;
  D.weekStart = (function () {
    var d = new Date(TODAY);
    var dow = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dow);
    return d;
  })();

  D.addDays = addDays;
  D.parse = parse;
  D.iso = iso;
  D.fmtDate = function (d, opts) {
    var dt = typeof d === 'string' ? parse(d) : d;
    return dt.toLocaleDateString('en-US', opts || { month: 'short', day: 'numeric' });
  };
  D.fmtLong = function (d) {
    var dt = typeof d === 'string' ? parse(d) : d;
    return dt.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  D.todayLong = TODAY.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

  /* -------------------------------------------------------------- org -- */
  D.org = {
    id: 'SBC',
    name: 'SAPBDC Consulting LLC',
    legalName: 'SAPBDC Consulting LLC',
    hq: 'Columbus, OH · United States',
    industry: 'Professional Consulting Services',
    reportingCurrency: 'USD',
    fiscalYearEnd: '31 December',
    employees: 4180,
    revenue: 268000000
  };

  D.entities = [
    { id: 'E-US', code: 'SBC-US', name: 'SAPBDC Consulting LLC', short: 'SAPBDC US', country: 'United States', currency: 'USD', cashShare: 0.605 },
    { id: 'E-CA', code: 'SBC-CA', name: 'SAPBDC Consulting Canada Ltd.', short: 'SAPBDC Canada', country: 'Canada', currency: 'CAD', cashShare: 0.168 },
    { id: 'E-UK', code: 'SBC-UK', name: 'SAPBDC Consulting UK Ltd.', short: 'SAPBDC UK', country: 'United Kingdom', currency: 'GBP', cashShare: 0.141 },
    { id: 'E-MX', code: 'SBC-MX', name: 'SAPBDC Consulting Mexico S. de R.L.', short: 'SAPBDC Mexico', country: 'Mexico', currency: 'MXN', cashShare: 0.086 }
  ];

  D.fx = {
    USD: { rate: 1, symbol: '$' },
    CAD: { rate: 0.73, symbol: 'C$' },
    GBP: { rate: 1.27, symbol: '£' },
    MXN: { rate: 0.052, symbol: 'MX$' }
  };

  /* ----------------------------------------------------------- liquidity -- */
  D.openingCash = 18500000;
  D.undrawnFacilities = 10000000;
  D.minCashPolicy = 8000000;
  D.warningBuffer = 10500000;

  D.facilities = [
    { id: 'F-RCF', name: 'Revolving credit facility', lender: 'Fifth Third Bank', committed: 25000000, drawn: 18500000, rate: 5.85, maturity: '2027-06-30' },
    { id: 'F-TL', name: 'Term loan B', lender: 'Regions Bank', committed: 15000000, drawn: 11500000, rate: 6.10, maturity: '2028-03-31' }
  ];

  D.banks = [
    { id: 'B-FITB', name: 'Fifth Third Bank', short: 'FITB', color: '#0F4C81', cash: 7400000 },
    { id: 'B-RF', name: 'Regions Bank', short: 'RF', color: '#0C6B4F', cash: 5200000 },
    { id: 'B-TFC', name: 'Truist Bank', short: 'TFC', color: '#4B2E83', cash: 3600000 },
    { id: 'B-HSBC', name: 'HSBC', short: 'HSBC', color: '#B01F24', cash: 2300000 }
  ];

  D.currencyCash = { USD: 12400000, CAD: 2400000, GBP: 2000000, MXN: 1700000 };

  /* -------------------------------------------------------------- people -- */
  D.people = [
    { id: 'P1', name: 'Megan Caldwell', role: 'Chief Financial Officer', initials: 'MC' },
    { id: 'P2', name: 'Derek Whitfield', role: 'Group Treasurer', initials: 'DW' },
    { id: 'P3', name: 'Renee Alvarez', role: 'FP&A Director', initials: 'RA' },
    { id: 'P4', name: 'Tyler Brooks', role: 'Treasury Manager', initials: 'TB' }
  ];

  /* ------------------------------------------------------- 13-week plan -- */
  /* Weekly drivers in USD: collections, supplier, payroll, opex, tax, debt, capex */
  var plan = [
    [4690000, 2750000, 0,       950000, 0,       0,       0],
    [4340000, 2900000, 2450000, 950000, 0,       0,       0],
    [4570000, 2680000, 0,       950000, 0,       0,       820000],
    [4180000, 3050000, 2450000, 950000, 1650000, 0,       0],
    [4610000, 2720000, 0,       950000, 0,       1120000, 0],
    [4130000, 2860000, 2450000, 950000, 0,       0,       0],
    [4470000, 2640000, 0,       950000, 0,       0,       0],
    [4030000, 2980000, 2450000, 950000, 0,       0,       0],
    [4320000, 2700000, 0,       950000, 0,       0,       900000],
    [4100000, 2820000, 2450000, 950000, 0,       0,       0],
    [4400000, 2660000, 0,       950000, 0,       1180000, 0],
    [3960000, 3010000, 2450000, 950000, 0,       0,       0],
    [4230000, 2740000, 0,       950000, 1900000, 0,       0]
  ];

  D.weekCount = 13;
  D.weeks = plan.map(function (r, i) {
    var start = addDays(D.weekStart, i * 7);
    return {
      index: i + 1,
      start: iso(start),
      end: iso(addDays(start, 6)),
      label: 'W' + (i + 1),
      collections: r[0], supplier: r[1], payroll: r[2],
      opex: r[3], tax: r[4], debt: r[5], capex: r[6]
    };
  });

  /* Named events used by the liquidity calendar. */
  D.events = [
    { week: 1, day: 2, type: 'blue', label: 'Customer collections settle' },
    { week: 2, day: 3, type: 'blue', label: 'Payroll run' },
    { week: 4, day: 1, type: 'amber', label: 'Quarterly tax payment' },
    { week: 5, day: 4, type: 'blue', label: 'RCF interest payment' },
    { week: 8, day: 2, type: 'blue', label: 'Payroll run' },
    { week: 9, day: 5, type: 'amber', label: 'Capex milestone payment' },
    { week: 10, day: 1, type: 'red', label: 'Threshold breach risk' },
    { week: 11, day: 4, type: 'amber', label: 'Term loan instalment' },
    { week: 12, day: 2, type: 'red', label: 'Liquidity below policy floor' },
    { week: 13, day: 1, type: 'amber', label: 'Quarterly tax payment' }
  ];

  /* Opening cash split by legal entity. */
  D.entityCash = D.entities.reduce(function (acc, e) {
    acc[e.id] = Math.round(D.openingCash * e.cashShare);
    return acc;
  }, {});

  D.defaults = {
    collectionsPct: 100,
    delayDays: 0,
    supplierPct: 100,
    payrollPct: 100,
    opexPct: 100,
    taxPct: 100,
    financing: 0
  };

})(window);
